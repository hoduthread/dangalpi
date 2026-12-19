// Web3Forms public form identifier, never an account token.
export const formKey = import.meta.env.VITE_WEB3FORMS_ACCESS_KEY?.trim() ?? ''
export const feedbackEnabled = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(formKey)
