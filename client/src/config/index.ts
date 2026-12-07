export * from "./env";

// absolute, like the original URLs, so the axios instance's baseURL isn't prepended
export const AUTH_API_URL = `${window.location.origin}/api/auth`;
export const API_URL = `${window.location.origin}/api`;

export const SVG_LOGO_URL = "/images/zm_logo.svg";
