/** @type {import('@sveltejs/kit').Load} */
export async function load(event) {
  const [ parent_url = 'index', child_url ] = event.params['page']?.split('/') ?? []
  const page_url = child_url ?? parent_url
  const response = await event.fetch(`https://raw.githubusercontent.com/mateomorris/${event.params.site}/main/primo.json`)
  if (!response.ok) throw new Error(`Could not load site (HTTP ${response.status})`)
  const {site, pages, sections, symbols} = await response.json()
  const page = pages.find(page => page.url === (page_url ?? 'index'))

  return {
    user: {
      role: 'DEV'
    },
    site,
    page,
    pages,
    sections: sections.filter(s => s.page === page.id),
    symbols,
    config: {
      github_token: {}
    }
  }
}