// Shows the server's message and, for a 400 validation error, every detail
export default function ErrorMessage({ error }) {
  if (!error) {
    return null;
  }
  return (
    <div className="error">
      <p>{error.message}</p>
      {error.details?.length > 0 && (
        <ul>
          {error.details.map((detail) => (
            <li key={detail}>{detail}</li>
          ))}
        </ul>
      )}
    </div>
  );
}