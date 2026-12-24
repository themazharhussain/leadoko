// These forms take another mailbox's login, never the signed-in person's, so the browser and password managers must
// not fill in a saved one. Chrome ignores autocomplete="off" on password fields but respects "new-password";
// 1Password and LastPass read their own markers.
const IGNORE_PASSWORD_MANAGERS = { 'data-1p-ignore': true, 'data-lpignore': 'true' } as const;

export const NO_AUTOFILL_EMAIL = { autoComplete: 'off', ...IGNORE_PASSWORD_MANAGERS } as const;
export const NO_AUTOFILL_PASSWORD = { autoComplete: 'new-password', ...IGNORE_PASSWORD_MANAGERS } as const;
