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

export interface Session {
  id: string;
  name: string;
  facilitatorToken: string;
  passwordHash: string;
  /** participant id of the facilitator when they also vote */
  facilitatorPid?: string;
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
  round: null | {
    itemId: string;
    anonymous: boolean;
    votedCount: number;
    total: number;
    myVote?: string;
  };
}
