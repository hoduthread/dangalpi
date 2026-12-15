// Accept only direct public profile links. Vite variables are always public.
export function supportLinks(toonation = '', coffee = '', english = false) {
  const providers = [
    {
      name: english ? 'Toonation' : '투네이션',
      hint: english ? 'Korea' : '국내 후원',
      lang: english ? 'en' : 'ko',
      url: toonation.trim(),
      valid: /^https:\/\/(?:www\.)?toon\.at\/donate\/[A-Za-z0-9_-]+\/?$/,
    },
    {
      name: 'Buy Me a Coffee',
      hint: 'Global',
      lang: 'en',
      url: coffee.trim(),
      valid: /^https:\/\/(?:www\.)?buymeacoffee\.com\/[A-Za-z0-9_-]+\/?$/,
    },
  ]
  if (english) providers.reverse()
  return providers.filter(({ url, valid }) => valid.test(url))
}
