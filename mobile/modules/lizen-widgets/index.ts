// The native home-screen widgets ("My today" and "Everything"). They draw and
// tick on their own, without JavaScript; the app only hands them the login,
// the look and the latest board. Android only: elsewhere this is null.
import { requireOptionalNativeModule } from 'expo';

interface LizenWidgetsNative {
  /** Saves the config (and the board, if newer than the saved one) and redraws. True when something changed. */
  update(config: string, board: string | null, fetchedAt: number): Promise<boolean>;
  /** Ticks made on a widget that the server has not confirmed yet, as JSON. */
  pendingTicks(): string;
  /** The board the widget last fetched, as `{fetchedAt, board}` JSON, or null. */
  cachedBoard(): string | null;
  /** Problems the widget ran into, newest first, as a JSON list of lines. */
  log(): string;
  /** Asks the launcher to place a one-task widget for this task. False when it cannot. */
  pinHabit(taskId: string, name: string): Promise<boolean>;
  clearLog(): void;
}

export default requireOptionalNativeModule<LizenWidgetsNative>('LizenWidgets');
