// Lets any screen open the "report a problem" panel.
export const OPEN_EVENT = "racm-report";
export const openReport = () => window.dispatchEvent(new Event(OPEN_EVENT));
