export type LessonAction = "read" | "move" | "drop" | "clear" | "shift" | "lock";

export interface LessonStep {
  readonly id: string;
  readonly group: number;
  readonly title: string;
  readonly body: string;
  readonly readyBody?: string;
  readonly action: LessonAction;
  readonly waitingLabel?: string;
}

export const lessonStepCount = 9;

export const lessonSteps: readonly LessonStep[] = [
  {
    id: "source",
    group: 1,
    title: "Where pieces come from",
    body: "The piece you will play next is already waiting in the Next box, beside the board. It does not come out of the stack. When the piece on the board locks, the waiting one enters from the top.",
    action: "read",
  },
  {
    id: "path",
    group: 2,
    title: "Where it drops",
    body: "The solid piece is the one you are playing. The pale piece below it is where it will land. The path is straight down that column, until it meets the floor or the stack.",
    action: "read",
  },
  {
    id: "actions",
    group: 3,
    title: "While it is falling",
    body: "You can slide a falling piece and turn it. Left and right, or A and D, move it. X or Up turns it clockwise. Z turns it the other way. It will not fall on its own yet. Try a move or a turn.",
    action: "move",
    waitingLabel: "Move or turn the piece",
    readyBody:
      "That is steering. The piece stays where you put it until you drop it. Continue when you are ready.",
  },
  {
    id: "setup-flat",
    group: 4,
    title: "A flat top",
    body: "A good stack is mostly flat. A hole you did not mean to leave is a cell later pieces cannot reach. Lock a piece on a surface, not over an empty gap.",
    action: "read",
  },
  {
    id: "setup-i",
    group: 4,
    title: "The long piece",
    body: "The I piece is a bar of four cells. A common setup is a well one column wide. Leave that column empty, and drop the I into it when it arrives. That one drop can finish four rows.",
    action: "read",
  },
  {
    id: "setup-rest",
    group: 4,
    title: "Squares and the rest",
    body: "The O piece is a square. It wants a flat floor two cells wide. T, S, Z, J, and L should be turned until they sit without opening a hole under them. Look at the piece you have before you lock it.",
    action: "read",
  },
  {
    id: "drops",
    group: 5,
    title: "Quick drops",
    body: "You do not have to wait for gravity. Down, or S, lowers the piece one row. Space drops it the whole way to the pale landing spot. That is a hard drop. Press Down or Space.",
    readyBody:
      "The piece moved down because you asked it to. A hard drop also locks it the moment it lands. Continue when you want to see a finished row.",
    action: "drop",
    waitingLabel: "Drop the piece",
  },
  {
    id: "row",
    group: 6,
    title: "Finishing a row",
    body: "The bottom row is full except for a gap the width of the I piece, and the piece is already lined up. Space drops it into the gap. A row with every cell filled disappears.",
    readyBody:
      "The row is gone, and the cells above it fall into the space. In Cast, that clear also stores a shift: the arrow on the right.",
    action: "clear",
    waitingLabel: "Finish the row",
  },
  {
    id: "next-rows",
    group: 7,
    title: "Setting up the next rows",
    body: "The next piece is already in the Next box. Glance at it before you lock. If an I is coming, keep the well. If an O is coming, keep a flat two-cell floor. The surface you leave is the floor for every row after this.",
    action: "read",
  },
  {
    id: "shift",
    group: 8,
    title: "What shifting does",
    body: "A shift takes the falling piece off the board and sends it to the layout, the shape on the right. Cells that land on an open square stay. Cells that miss are discarded. You stored one shift when the row cleared. Press Shift.",
    readyBody:
      "The piece left the board. It is on the layout now, waiting for you to place it.",
    action: "shift",
    waitingLabel: "Press Shift",
  },
  {
    id: "shift-actions",
    group: 9,
    title: "While you are shifting",
    body: "On the layout the piece does not fall. Arrows, or W A S D, slide it. X and Z turn it. Enter locks the cells that cover open squares. Esc sends it back to the board and keeps the shift. Place it on the blue squares, then press Enter.",
    action: "lock",
  },
];
