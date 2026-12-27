export function CoachAnswer({ answer }: { answer: string }) {
  return (
    <div className="mt-3 rounded-lg border border-primary/20 bg-primary/5 p-3 text-sm">
      <p className="font-medium">AI Coach</p>
      <p className="mt-1 whitespace-pre-wrap">{answer}</p>
    </div>
  );
}
