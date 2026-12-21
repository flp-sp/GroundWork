export type NoticeKind = "success" | "error" | "info";

export type GitNotice = {
  id: number;
  kind: NoticeKind;
  text: string;
};

export type GitActionKey =
  | "fetch"
  | "pull"
  | "push"
  | "refresh"
  | "checkout"
  | "remote"
  | "stage"
  | "unstage"
  | "discard"
  | "commit"
  | "init";

export type GitBusyAction = GitActionKey | null;
