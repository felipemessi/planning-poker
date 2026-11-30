export type ItemStatus = "pending" | "voting" | "done";

export interface Result {
  votes: Record<string, string>; // participantId -> value
  anonymous: boolean;
  average: number | null;
  median: number | null;
  closedAt: number;
}

export interface Item {
  id: string;
  key?: string;
  title: string;
  description: string;
  type?: string; // tipo do item (Story, Bug, Task…)
  parent?: { key?: string; title?: string };
  status: ItemStatus;
  estimate?: string;
  result?: Result;
}

export interface Participant {
  id: string;
  name: string;
  token?: string; // secret, never sent to clients
}

export interface Round {
  itemId: string;
  anonymous: boolean;
  votes: Record<string, string>;
}

export interface Plan {
  capacity: number | null; // limite de pontos do time
  selected: string[]; // ids dos itens que entram na sprint
  concluded: boolean; // agilista concluiu as votações
}

export interface Session {
  id: string;
  name: string;
  facilitatorToken: string;
  passwordHash: string;
  /** participant id of the facilitator when they also vote */
  facilitatorPid?: string;
  plan?: Plan;
  scores: string[];
  items: Item[];
  participants: Participant[];
  round: Round | null;
}

// ---- What the client receives ----
export interface ViewParticipant {
  id: string;
  name: string;
  claimed: boolean;
  voted?: boolean; // only when it is allowed to be known
}

export interface ViewItem extends Omit<Item, "result"> {
  result?: {
    anonymous: boolean;
    average: number | null;
    median: number | null;
    /** facilitator: all values (named unless anonymous). participant: only own vote. */
    votes: { name?: string; value: string }[];
    myVote?: string;
  };
}

export interface View {
  id: string;
  name: string;
  role: "facilitator" | "participant" | "guest";
  me?: string; // participant id
  scores: string[];
  items: ViewItem[];
  participants: ViewParticipant[];
  plan: { capacity: number | null; selected: string[]; concluded: boolean; ready: boolean };
  round: null | {
    itemId: string;
    anonymous: boolean;
    votedCount: number;
    total: number;
    myVote?: string;
  };
}
