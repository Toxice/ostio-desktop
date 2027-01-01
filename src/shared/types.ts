export interface Problem {
  code: string
  message: string
  fix: string
}

export interface EngineErrorDetail {
  code: string
  message: string
  fix: string
  where?: string
  retryable?: boolean
  status?: number
  warning?: boolean
}

export interface ActionState {
  name: string
  description: string
}

export interface AgentState {
  name: string
  file: string
  status: 'running' | 'stopped' | 'broken' | string
  problems: EngineErrorDetail[]
  actions: ActionState[]
}

export interface Connected {
  name: string
  address: string
  other: boolean
  allowed: string[]
  per_hour: number
  used: number
  paused: boolean
  since: string
  again?: boolean
}

export interface ConnectionRequest {
  id: string
  name: string
  said_name: string
  address: string
  back_invite: boolean
  asked: string
  check?: string
}

export interface PendingLink {
  name: string
  address: string
  state: 'waiting' | 'refused' | 'failed' | string
  asked: string
  check?: string
}

export interface Reachable {
  name: string
  address: string
  clock_minutes?: number
  again?: boolean
}

export interface HubEvent {
  at: string
  conn: string
  agent: string
  action: string
  state: string
  text: string
  took_ns: number
  kind?: string
}

export type FileTier = 'standard' | 'warning'

export interface FileRef {
  id: string
  name: string
  size: number
  sha256: string
  media_type: string
  tier: FileTier
  warning?: string
  transport: 'local' | 'relay' | 'blob' | string
  chunk_size?: number
  chunk_hashes?: string[]
  enc_key_b64?: string
  enc_salt_b64?: string
  blob_urls?: string[]
  store_hint?: 'github' | 's3' | string
  local_path?: string
}

export interface Session {
  id: string
  agent: string
  name: string
  folder: string
  status: 'working' | 'idle' | 'away' | string
  asks: boolean
  blind: boolean
  seen: string
  people?: string[]
  /** The id of our terminal it runs in. Missing outside the app, and with an older hub. */
  terminal?: string
}

export interface Message {
  id: string
  from: string
  text: string
  at: string
  state: 'held' | 'waiting' | 'read' | 'refused' | 'sent' | string
  /** Missing when it was read under a hub before 0.7.0. */
  read_at?: string
  person?: boolean
  attachments?: FileRef[]
}

export interface Talk {
  id: string
  a: string
  b: string
  state: 'asked' | 'open' | 'refused' | 'paused' | string
  each_time: boolean
  /** The user said yes. Missing: this hub cannot take it back. */
  allowed?: boolean
  /** Missing also where a hub before 0.7.0 got the yes. */
  allowed_at?: string
  stopped: boolean
  after_turn_only?: boolean
  hour: number
  messages: Message[]
}

export interface RemoteSession {
  name: string
  agent: string
  status: 'working' | 'idle' | 'away' | string
}

export interface RemotePerson {
  name: string
  online: boolean
  sessions: RemoteSession[]
}

export interface PendingFile {
  name: string
  size: number
  sha256: string
  media_type: string
  tier: FileTier
  warning?: string
}

export interface PendingSend {
  id: string
  from: string
  to: string
  person: string
  text: string
  files: PendingFile[]
  can_native: boolean
  has_warning: boolean
  preferred_via?: string
  suggested_repo?: string
  has_gh_cli: boolean
  created_at: string
}

export interface StorageProfile {
  name: string
  kind: 'github' | 's3' | string
  default?: boolean
  repo?: string
  tag?: string
  private?: boolean
  endpoint?: string
  bucket?: string
  region?: string
  prefix?: string
}

export interface EngineState {
  door: string
  door_checked: boolean
  agents: AgentState[]
  connections: Connected[]
  requests: ConnectionRequest[]
  pending: PendingLink[]
  reach: Reachable[]
  events: HubEvent[]
  problems: Problem[]
  sessions: Session[]
  talks: Talk[]
  remote: RemotePerson[]
  pending_sends?: PendingSend[]
  storage?: StorageProfile[]
  /** Every message is on hold. Missing: this hub cannot do it. */
  hold?: boolean
}

export interface SendChoice {
  mode: 'native' | 'github' | 's3' | 'cancel'
  profile?: string
  repo?: string
  create_repo?: boolean
  private?: boolean
  token?: string
  collaborator?: string
  remember?: boolean
}

export interface ConfirmRequestForm {
  allowed: string[]
  sessions: string[]
  per_hour: number
  back: boolean
}

export type Connection = 'starting' | 'running' | 'stopped'

export interface EngineCapabilities {
  files: boolean
  delivery: boolean
}

export type ActionResult = { ok: true } | { ok: false; message: string; fix: string }

export type PreviewResult = { ok: true; text: string; cut?: true } | { ok: false; message: string; fix: string }

export interface TerminalInfo {
  id: string
  name: string
  agent: string
  folder: string
  state: 'running' | 'exited'
  exitCode?: number
  sessionId?: string
  startedAt?: number
  endedAt?: number
}

export interface StartTerminalRequest {
  name: string
  agentId: string
  folder: string
  worktree?: { branch: string }
}

/** One agent on this computer, as `ostio setup --status` tells it. */
export interface AgentLink {
  id: string
  name: string
  state: 'missing' | 'on' | 'old' | 'off' | 'manual' | 'unknown'
  folder: string
  commands: string[]
  note: string
  after: string
  problem: string
}

export type SetupResult =
  | { ok: true; agent: AgentLink }
  | { ok: false; message: string; fix: string; output: string }

export interface SessionMenuOptions {
  id: string
  pinned: boolean
  folder: string
  close?: 'Close session' | 'Stop sharing'
}

/** The terminal is stopped and leaves the list; the session is not shared any more. */
export interface CloseTarget {
  terminalId?: string
  sessionId?: string
}

export interface AgentOption {
  id: string
  name: string
  command: string
}

export interface ChangedFile {
  path: string
  oldPath?: string
  status: 'added' | 'changed' | 'deleted' | 'renamed' | 'new'
  size: number
  binary: boolean
}

export type GitChangesResult =
  | { kind: 'ok'; files: ChangedFile[] }
  | { kind: 'not-git' }
  | { kind: 'missing' }
  | { kind: 'error'; message: string }

export interface WindowBounds {
  x?: number
  y?: number
  width: number
  height: number
}

/** What it takes to start a session of the last time again. */
export interface LastSession {
  name: string
  agentId: string
  folder: string
}

export type RestorableSession = LastSession & { exists: boolean }

export interface DesktopSettings {
  theme: 'system' | 'light' | 'dark'
  notifications: boolean
  terminalAlwaysDark: boolean
  closeTo: 'tray' | 'quit'
  zoom: number
  sidebarWidth: number
  sidebarCollapsed: boolean
  pins: string[]
  windowBounds?: WindowBounds
  readPositions: Record<string, string>
  /** Written by the main process; missing when there are none. */
  lastSessions?: LastSession[]
}

export interface Bridge {
  onState(cb: (state: EngineState) => void): () => void
  onConnection(
    cb: (info: {
      connection: Connection
      can: EngineCapabilities
      error?: { code: string; message: string; fix: string }
    }) => void
  ): () => void
  restartEngine(): Promise<ActionResult>
  allow(talk: string, seen: string[]): Promise<ActionResult>
  allowEach(talk: string, seen: string[]): Promise<ActionResult>
  refuse(talk: string): Promise<ActionResult>
  pause(talk: string): Promise<ActionResult>
  goOn(talk: string): Promise<ActionResult>
  setAfterTurn(talk: string, on: boolean): Promise<ActionResult>
  /** Ends the yes to a conversation: the next message waits for the user. */
  takeBack(talk: string): Promise<ActionResult>
  askEachTime(talk: string, on: boolean): Promise<ActionResult>
  write(talk: string, text: string): Promise<ActionResult>
  /** Holds every message to every session, or releases them. */
  setHold(on: boolean): Promise<ActionResult>
  /** The text of a file in a message that waits. */
  previewAttachment(messageId: string, attachmentId: string): Promise<PreviewResult>
  chooseFiles(id: string, choice: SendChoice): Promise<ActionResult>
  confirmRequest(id: string, form: ConfirmRequestForm): Promise<ActionResult>
  refuseRequest(id: string): Promise<ActionResult>
  getSettings(): Promise<DesktopSettings>
  saveSettings(patch: Partial<DesktopSettings>): Promise<DesktopSettings>
  /** The sessions of the last time, and if their folders are still there. */
  lastSessions(): Promise<RestorableSession[]>
  availableAgents(): Promise<AgentOption[]>
  /** null: it could not check. */
  agentLinks(): Promise<AgentLink[] | null>
  connectAgent(id: string): Promise<SetupResult>
  disconnectAgent(id: string): Promise<SetupResult>
  startTerminal(
    req: StartTerminalRequest
  ): Promise<{ ok: true; terminal: TerminalInfo } | { ok: false; message: string; fix: string }>
  writeTerminal(id: string, data: string): Promise<ActionResult>
  resizeTerminal(id: string, cols: number, rows: number): Promise<ActionResult>
  closeSession(target: CloseTarget): Promise<ActionResult>
  getTerminalBuffer(id: string): Promise<string>
  onTerminals(cb: (terminals: TerminalInfo[]) => void): () => void
  onTerminalData(cb: (id: string, data: string) => void): () => void
  pickFolder(): Promise<string | null>
  openExternalTerminal(folder: string): Promise<ActionResult>
  openExternalUrl(url: string): Promise<ActionResult>
  onOpenWaiting(cb: (waitingId: string) => void): () => void
  gitChanges(folder: string): Promise<GitChangesResult>
  gitFileDiff(folder: string, path: string): Promise<string>
  showSessionMenu(opts: SessionMenuOptions): Promise<string | null>
}
