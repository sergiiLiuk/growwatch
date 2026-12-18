// SEO pieces for the <head>: page addresses, hreflang alternates and JSON-LD.
const PATH = { da: '/', en: '/en/' };

export const pageUrl = (site, lang) => site.baseUrl + PATH[lang];

export function alternates(site, langs) {
  return [
    ...langs.map((l) => ({ hreflang: l, href: pageUrl(site, l) })),
    { hreflang: 'x-default', href: pageUrl(site, 'da') },
  ];
}

const strip = (html) => String(html).replace(/<[^>]+>/g, '');

export function jsonLd(site, lang, { name, description, faq }) {
  const url = pageUrl(site, lang);
  const graph = [
    {
      '@type': 'SoftwareApplication',
      name,
      description,
      url,
      applicationCategory: 'LifestyleApplication',
      operatingSystem: 'Android, iOS, Web',
      inLanguage: lang,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'DKK' },
      publisher: { '@id': site.baseUrl + '/#org' },
    },
    {
      '@type': 'Organization',
      '@id': site.baseUrl + '/#org',
      name: 'GrowWatch',
      url: site.baseUrl + '/',
      logo: site.baseUrl + '/apple-touch-icon.png',
      email: 'support@growwatch.dk',
    },
    { '@type': 'WebSite', name: 'GrowWatch', url, inLanguage: lang },
    {
      '@type': 'FAQPage',
      mainEntity: faq.map((f) => ({
        '@type': 'Question',
        name: strip(f.q),
        acceptedAnswer: { '@type': 'Answer', text: strip(f.a) },
      })),
    },
  ];
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
}
