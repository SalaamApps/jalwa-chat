export const TOKEN_KEY = 'jalwa.session'

export const readToken = (): string | null => localStorage.getItem(TOKEN_KEY)

export const writeToken = (token: string | null) => {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}
