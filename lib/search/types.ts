/** One searchable chunk: a lesson's intro, one ConceptBlock, its lab, takeaways or quiz. */
export type SearchDoc = {
  href: string;
  /** element id of the chunk's heading on the lesson page, if it has one */
  anchor?: string;
  track: string;
  section: string;
  lesson: string;
  heading: string;
  text: string;
};

/** Same rule the page uses to give each ConceptBlock heading an id. */
export function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
