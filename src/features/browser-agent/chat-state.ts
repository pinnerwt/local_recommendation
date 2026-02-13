export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
}

export interface ChatStateDeps {
  loadSession: () => Promise<ChatMessage[]>;
  saveSession: (messages: ChatMessage[]) => Promise<void>;
}

export class ChatState {
  private messages: ChatMessage[] = [];

  constructor(private readonly deps: ChatStateDeps) {}

  addMessage(role: ChatMessage['role'], content: string): ChatMessage {
    const message: ChatMessage = {
      id: this.generateId(),
      role,
      content,
      timestamp: Date.now(),
    };

    this.messages.push(message);
    return { ...message };
  }

  getHistory(): ChatMessage[] {
    return this.messages.map((message) => ({ ...message }));
  }

  clear(): void {
    this.messages = [];
  }

  async load(): Promise<void> {
    const loaded = await this.deps.loadSession();
    this.messages = loaded.map((message) => ({ ...message }));
  }

  async save(): Promise<void> {
    await this.deps.saveSession(this.getHistory());
  }

  private generateId(): string {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }

    return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
