type Props = {
  icon: string;
  label: string;
  title?: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
};

export default function IconButton({ icon, label, title, onClick, disabled = false, danger = false }: Props) {
  return (
    <button
      type="button"
      className={`git-icon-btn${danger ? " danger" : ""}`}
      aria-label={label}
      title={title ?? label}
      onClick={onClick}
      disabled={disabled}
    >
      <span aria-hidden="true">{icon}</span>
    </button>
  );
}
