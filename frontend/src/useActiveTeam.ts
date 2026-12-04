import { useEffect, useState } from "react";
import { readActiveTeam } from "./teamScope";

export function useActiveTeam(): string | null {
  const [team, setTeam] = useState(readActiveTeam());
  useEffect(() => {
    const sync = () => setTeam(readActiveTeam());
    window.addEventListener("portal:team-changed", sync);
    return () => window.removeEventListener("portal:team-changed", sync);
  }, []);
  return team;
}
