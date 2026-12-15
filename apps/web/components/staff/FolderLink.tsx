/** Opens the customer's photos folder in Google Drive, made when they checked in. */
export function FolderLink({ folderId, className = "" }: { folderId: string; className?: string }) {
  if (!folderId) return null;
  return (
    <a
      href={`https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}`}
      target="_blank"
      rel="noreferrer"
      className={`font-semibold text-[var(--tasa-navy)] underline underline-offset-2 ${className}`}
    >
      📁 Photos folder
    </a>
  );
}
