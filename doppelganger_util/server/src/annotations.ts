import { nextId, type Database } from './store/db';

// Notes drawn on a screen in Build's phone (vault/Specs/Build Agent Spec.md, Annotations):
// a box where something should go, a comment pinned to a spot, or a freehand sketch. Each
// says what the person wants there or changed, in its text. Positions are fractions of the
// phone's screen (0 to 1), so they hold when the phone is drawn at another size. Like links
// and data, these are only records: nothing is written to the code. The agent reads the open
// ones when it builds a screen, and may mark one addressed with a reply; only a person
// resolves one.

export type AnnotationKind = 'box' | 'comment' | 'sketch';
export type AnnotationStatus = 'open' | 'addressed' | 'resolved';
export type Author = 'person' | 'agent';

export const ANNOTATION_KINDS: AnnotationKind[] = ['box', 'comment', 'sketch'];
const STATUSES: AnnotationStatus[] = ['open', 'addressed', 'resolved'];

export interface Point {
  x: number;
  y: number;
}

export interface Annotation {
  id: string;
  screen: string;
  kind: AnnotationKind;
  /** A box's corner and size, a comment's pin (w and h 0), or a sketch's bounds. Fractions of the screen. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** A sketch's stroke, as fractions of the screen. Empty for a box or a comment. */
  points: Point[];
  /** What the person wants here, or changed. */
  text: string;
  author: Author;
  status: AnnotationStatus;
  /** The agent's answer when it marks the note addressed. */
  reply: string;
  created: string;
}

export interface NewAnnotation {
  screen: string;
  kind: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  points?: unknown;
  text?: string;
  from?: string;
}

export interface AnnotationPatch {
  text?: string;
  status?: string;
  reply?: string;
  from?: string;
}

type Fail = (status: number, message: string) => never;

interface Row {
  id: string;
  screen: string;
  kind: AnnotationKind;
  x: number;
  y: number;
  w: number;
  h: number;
  points: string;
  text: string;
  author: Author;
  status: AnnotationStatus;
  reply: string;
  created: string;
}

const MAX_POINTS = 2000;

export function createAnnotations(options: {
  db: Database;
  project: string;
  fail: Fail;
  /** The screen's title, or undefined when there is no screen by that name. */
  titleOf: (name: string) => string | undefined;
  /** Runs a write and publishes the map. */
  changed: <T>(work: () => T) => T;
}) {
  const { db, project, changed } = options;
  const fail: Fail = options.fail;
  const now = () => new Date().toISOString();
  const toAnnotation = ({ points, id, screen, kind, x, y, w, h, text, author, status, reply, created }: Row): Annotation => ({
    id,
    screen,
    kind,
    x,
    y,
    w,
    h,
    points: JSON.parse(points) as Point[],
    text,
    author,
    status,
    reply,
    created,
  });
  const row = (id: string) => db.prepare('SELECT * FROM screen_annotation WHERE project_id = ? AND id = ?').get(project, id) as unknown as Row | undefined;

  function requireAnnotation(id: string): Row {
    const found = row(id);
    if (!found) fail(404, `No annotation ${id}`);
    return found;
  }

  return {
    /** Every annotation, oldest first, for the Build map. */
    view(): Annotation[] {
      return (db.prepare('SELECT * FROM screen_annotation WHERE project_id = ? ORDER BY rowid').all(project) as unknown as Row[]).map(toAnnotation);
    },

    add(input: NewAnnotation): Annotation {
      if (!options.titleOf(input.screen)) fail(404, `No screen called ${input.screen}`);
      if (!ANNOTATION_KINDS.includes(input.kind as AnnotationKind)) fail(400, `kind must be one of ${ANNOTATION_KINDS.join(', ')}`);
      const kind = input.kind as AnnotationKind;
      const author = authorOf(input.from);
      const points = kind === 'sketch' ? stroke(input.points) : [];
      if (kind === 'sketch' && points.length < 2) fail(400, 'A sketch needs at least two points');
      const bounds = kind === 'sketch' ? boundsOf(points) : { x: fraction(input.x, 'x'), y: fraction(input.y, 'y'), w: kind === 'box' ? fraction(input.w, 'w') : 0, h: kind === 'box' ? fraction(input.h, 'h') : 0 };
      if (kind === 'box' && (bounds.w <= 0 || bounds.h <= 0)) fail(400, 'A box needs a width and a height');
      const text = input.text?.trim() ?? '';
      if (kind === 'comment' && !text) fail(400, 'A comment needs some text');
      const id = changed(() => {
        const next = nextId(db, project, 'a');
        db.prepare('INSERT INTO screen_annotation (project_id, id, screen, kind, x, y, w, h, points, text, author, status, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
          project,
          next,
          input.screen,
          kind,
          bounds.x,
          bounds.y,
          bounds.w,
          bounds.h,
          JSON.stringify(points),
          text,
          author,
          'open',
          now(),
        );
        return next;
      });
      return toAnnotation(row(id)!);
    },

    /**
     * Changes an annotation's text, status or reply. The agent may only mark one `addressed`
     * (or open it again) and reply; it can't resolve one, or change what a person wrote.
     */
    update(id: string, patch: AnnotationPatch): Annotation {
      const found = requireAnnotation(id);
      const by = authorOf(patch.from);
      if (patch.status !== undefined && !STATUSES.includes(patch.status as AnnotationStatus)) fail(400, `status must be one of ${STATUSES.join(', ')}`);
      if (by === 'agent') {
        if (patch.status === 'resolved') fail(409, 'Only a person resolves an annotation: mark it addressed, and say what you did in reply');
        if (patch.text !== undefined && found.author === 'person') fail(409, 'A person wrote this annotation, so its text is kept: reply instead');
      }
      const text = patch.text === undefined ? found.text : patch.text.trim();
      if (found.kind === 'comment' && !text) fail(400, 'A comment needs some text');
      changed(() =>
        db
          .prepare('UPDATE screen_annotation SET text = ?, status = ?, reply = ? WHERE project_id = ? AND id = ?')
          .run(text, patch.status ?? found.status, patch.reply === undefined ? found.reply : patch.reply.trim(), project, id),
      );
      return toAnnotation(row(id)!);
    },

    /** Removes an annotation. The agent may remove only its own. */
    remove(id: string, from?: string) {
      const found = requireAnnotation(id);
      if (authorOf(from) === 'agent' && found.author !== 'agent') fail(409, 'A person made this annotation, so only a person removes it');
      changed(() => db.prepare('DELETE FROM screen_annotation WHERE project_id = ? AND id = ?').run(project, id));
    },

    /** Removes a screen's annotations, when the screen itself goes. Runs inside the caller's write. */
    forgetScreen(screen: string) {
      db.prepare('DELETE FROM screen_annotation WHERE project_id = ? AND screen = ?').run(project, screen);
    },
  };

  function authorOf(from: string | undefined): Author {
    if (from === undefined || from === 'person') return 'person';
    if (from === 'agent') return 'agent';
    fail(400, 'from must be person or agent');
  }

  function fraction(value: unknown, field: string): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) fail(400, `${field} must be a number`);
    return Math.min(1, Math.max(0, value));
  }

  function stroke(value: unknown): Point[] {
    if (!Array.isArray(value)) fail(400, 'points must be a list of {x, y}');
    if (value.length > MAX_POINTS) fail(400, `A sketch can have at most ${MAX_POINTS} points`);
    return value.map((point: unknown) => {
      const p = point as Partial<Point>;
      if (typeof point !== 'object' || point === null) fail(400, 'points must be a list of {x, y}');
      return { x: fraction(p.x, 'x'), y: fraction(p.y, 'y') };
    });
  }
}

function boundsOf(points: Point[]) {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export type Annotations = ReturnType<typeof createAnnotations>;
