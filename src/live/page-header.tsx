export function PageHeader({ title, description }: { title: string; description: string }) {
  return (
    <header className="auth-page-header">
      <p className="page-eyebrow">District management system</p>
      <h1>{title}</h1>
      <p>{description}</p>
    </header>
  );
}
