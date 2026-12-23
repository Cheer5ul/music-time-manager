export type TaskStatus = "ToDo" | "InProgress" | "Done";

export interface User {
  id: string;
  username: string;
  /** Changes on every upload; null/undefined means no avatar. */
  avatarVersion?: number | null;
}

export type AccountStatus = "Pending" | "Approved" | "Rejected" | "Banned";

export interface Me extends User {
  status: AccountStatus;
  isSiteAdmin: boolean;
  /** Null: an older account without an email yet. */
  email: string | null;
  /** Null until the intro tour is finished or skipped. */
  onboardingDoneAt: string | null;
}

export type GroupRole = "Owner" | "Member";

export interface Group {
  id: string;
  name: string;
  role: GroupRole;
  memberCount: number;
  createdAt: string;
  /** Changes on every upload; null/undefined means no project picture. */
  avatarVersion?: number | null;
}

export interface GroupMember {
  userId: string;
  username: string;
  role: GroupRole;
  joinedAt: string;
  avatarVersion: number | null;
}

export interface Invite {
  id: string;
  code: string;
  createdAt: string;
  expiresAt: string;
  maxUses: number | null;
  usedCount: number;
}

export interface AdminUser {
  id: string;
  username: string;
  status: AccountStatus;
  isSiteAdmin: boolean;
  createdAt: string;
}

export interface Subtask {
  id: string;
  title: string | null;
  status: TaskStatus;
  isOverdue: boolean;
  taskId: string;
  assignees?: User[] | null;
}

export interface Task {
  id: string;
  title: string | null;
  description: string | null;
  /** Start of the task. */
  dueDate: string;
  /** Length from dueDate; overdue once it ends. Null is a plain deadline: overdue at dueDate, a to-do chip in the calendar. */
  durationMinutes?: number | null;
  /** Minutes before dueDate to remind assignees in the mobile app. Null: the app's default lead time; empty: none. */
  reminderMinutes?: number[] | null;
  createdAt: string;
  status: TaskStatus;
  isOverdue: boolean;
  createdBy: string;
  recreatedFromTaskId: string | null;
  /** Title of the overdue task this one replaced (that task is deleted). */
  recreatedFromTitle?: string | null;
  assignees: User[] | null;
  /** Lists only: who the task is being handed to while that offer waits for an answer. */
  handoffTo?: User | null;
  subtasks: Subtask[] | null;
  /** Only in cross-project lists (my tasks, calendar). */
  groupId?: string | null;
  groupName?: string | null;
  /** Set when the task is a step of a release. */
  releaseId?: string | null;
  releaseTitle?: string | null;
}

export interface ReleaseSummary {
  id: string;
  title: string;
  releaseDate: string;
  stepCount: number;
  doneCount: number;
}

/** A release in the cross-project "Releases" page. */
export interface MyRelease extends ReleaseSummary {
  groupId: string;
  groupName: string;
  isPersonal: boolean;
  trackCount: number;
  /** Unresolved notes on its tracks. */
  openNotes: number;
}

export interface ReleaseStep {
  id: string;
  title: string;
  dueDate: string;
  done: boolean;
  position: number;
}

export interface ReleaseDetails {
  id: string;
  title: string;
  releaseDate: string;
  steps: ReleaseStep[];
}

export interface TrackVersion {
  id: string;
  number: number;
  fileName: string;
  sizeBytes: number;
  durationSeconds: number;
  uploadedBy: string;
  uploadedByName: string;
  uploadedAt: string;
}

export interface Track {
  id: string;
  title: string;
  position: number;
  /** Newest first. */
  versions: TrackVersion[];
  /** Unresolved comment threads across all versions. */
  openComments: number;
}

export type CommentKind = "Note" | "Praise";

export interface TrackComment {
  id: string;
  versionId: string;
  versionNumber: number;
  parentId?: string | null;
  /** Note: something to fix. Praise: a moment that works. Replies share their thread's kind. */
  kind: CommentKind;
  startSeconds: number;
  /** Null for a comment on a single moment. */
  endSeconds?: number | null;
  text: string;
  authorId: string;
  authorName: string;
  resolved: boolean;
  createdAt: string;
  /** Set once the author changed the text. */
  editedAt?: string | null;
}

export interface Playback {
  url: string;
  downloadUrl: string;
  durationSeconds: number;
  peaks: number[];
}

export interface Beat {
  id: string;
  title: string;
  bpm?: number | null;
  /** One spelling per key: C, C#, … B, minor with "m" (Am, F#m). */
  key?: string | null;
  comment?: string | null;
  /** Someone else's beat uploaded to be remade; false: the uploader's own, free to use. */
  rework: boolean;
  fileName: string;
  sizeBytes: number;
  durationSeconds: number;
  uploadedBy: string;
  uploadedByName: string;
  uploadedAt: string;
  takenBy?: string | null;
  takenByName?: string | null;
  takenAt?: string | null;
  /** Messages in the beat's discussion. */
  comments: number;
}

/** A message in a beat's discussion: same shape as a feed comment. */
export type BeatComment = FeedComment;

export interface UserStats {
  completedTasks: number;
  missedTasks: number;
}
export interface ProblemDetails {
  type?: string;
  title?: string;
  detail?: string;
  status?: number;
  errors?: Array<{ code: string; description: string }>;
}

export type MediaKind = "Image" | "Video" | "Audio";

export interface FeedMedia {
  id: string;
  kind: MediaKind;
  /** Signed storage URL, valid about 2 hours. */
  url: string;
  /** Images and videos; 0 for audio. */
  width: number;
  height: number;
  /** Videos and audio; 0 for images. */
  durationSeconds: number;
  /** Audio only: waveform bars 0..1. */
  peaks?: number[] | null;
  /** Audio only: the uploaded file's name. */
  fileName?: string | null;
}

export interface FeedPost {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarVersion?: number | null;
  text: string;
  publishedAt: string;
  media: FeedMedia[];
  likes: number;
  likedByMe: boolean;
  comments: number;
}

export interface FeedPage {
  posts: FeedPost[];
  /** Pass as ?before= for the next page; null on the last one. */
  nextBefore?: string | null;
}

export interface FeedComment {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarVersion?: number | null;
  text: string;
  createdAt: string;
}
