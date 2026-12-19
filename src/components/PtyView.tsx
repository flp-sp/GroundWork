import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { ptyResize, ptyWrite } from "../lib/pty";
import { ptyHistory, subscribePty } from "../lib/ptyStream";

type Props = {
  sessionId?: string;
  error?: string;
};

export default function PtyView({ sessionId, error }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const sessionRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const term = new Terminal({
      fontFamily: '"JetBrains Mono", "Cascadia Code", Consolas, "Noto Sans Mono", monospace',
      fontSize: 13,
      lineHeight: 1.35,
      cursorBlink: true,
      scrollback: 10000,
      theme: {
        background: "#12120c",
        foreground: "#cfccc2",
        cursor: "#ece9df",
        selectionBackground: "#2c3140",
        black: "#171610",
        red: "#e08a8a",
        green: "#7fc79a",
        yellow: "#e0b45c",
        blue: "#8fb4e8",
        magenta: "#c792ea",
        cyan: "#7fd1d1",
        white: "#ece9df",
        brightBlack: "#8b8d93",
        brightRed: "#f0a5a5",
        brightGreen: "#a4e0bc",
        brightYellow: "#f0d08a",
        brightBlue: "#b3d0f5",
        brightMagenta: "#dab6f5",
        brightCyan: "#a8e6e6",
        brightWhite: "#ffffff",
      },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    termRef.current = term;
    fitRef.current = fit;

    const dataSub = term.onData((data) => {
      const id = sessionRef.current;
      if (id) void ptyWrite(id, data).catch(() => undefined);
    });

    const resize = () => {
      if (!host.isConnected || host.clientWidth === 0 || host.clientHeight === 0) return;
      try {
        fit.fit();
        const id = sessionRef.current;
        if (id) void ptyResize(id, term.cols, term.rows).catch(() => undefined);
      } catch {
        // Ignore transient sizes while the panel is being resized.
      }
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    return () => {
      observer.disconnect();
      dataSub.dispose();
      term.dispose();
      termRef.current = null;
      fitRef.current = null;
    };
  }, []);

  useEffect(
    () => subscribePty((id, data) => {
      if (id === sessionRef.current) termRef.current?.write(data);
    }),
    [],
  );

  useEffect(() => {
    sessionRef.current = sessionId;
    const term = termRef.current;
    const fit = fitRef.current;
    if (!term || !fit) return;

    const initial = ptyHistory(sessionId);
    term.reset();
    if (initial) term.write(initial);
    if (error) term.write(`\r\n\x1b[31m${error}\x1b[0m\r\n`);

    if (hostRef.current && hostRef.current.clientWidth > 0 && hostRef.current.clientHeight > 0) {
      try {
        fit.fit();
        if (sessionId) void ptyResize(sessionId, term.cols, term.rows).catch(() => undefined);
      } catch {
        // Ignore transient sizes while the panel is being resized.
      }
    }
    term.focus();
  }, [sessionId, error]);

  return <div className="pty-host" ref={hostRef} />;
}
