const library = import.meta.glob('../../devcpp_source_code/Icons/*.ico', {
  query: '?inline',
  import: 'default',
  eager: true,
})
export const icons = Object.entries(library).map(([key, url]) => [key.split('/').pop(), url])
