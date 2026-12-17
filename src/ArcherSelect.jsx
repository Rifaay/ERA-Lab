import { Box, RowButton } from "./components/parts";

// Choose the archer first: with none chosen, everyone with a profile is listed. With one chosen there is nothing here:
// the header's archer picker is the one place to switch.
export default function ArcherSelect({ tr, athletes, selectedId, onPick, prompt }) {
  if (!selectedId || !athletes.some((a) => a.id === selectedId)) return (
    <Box title={prompt}>
      {athletes.map((a) => (
        <RowButton key={a.id} onPress={() => onPick(a.id)}>
          <span className="flex min-w-0 flex-col"><b>{a.name}</b>
            <small className="text-muted-foreground">{tr.archer.stage.replace("{n}", Number(a.stage || 0) + 1)} · {a.discipline === "barebow" ? tr.profile.barebow : tr.profile.recurve}</small></span>
        </RowButton>
      ))}
      {!athletes.length && <p>{tr.shell.noArchers}</p>}
    </Box>
  );
  return null;
}
