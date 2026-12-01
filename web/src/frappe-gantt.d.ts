declare module 'frappe-gantt' {
  const Gantt: new (el: HTMLElement, tasks: unknown[], options: Record<string, unknown>) => unknown;
  export default Gantt;
}
