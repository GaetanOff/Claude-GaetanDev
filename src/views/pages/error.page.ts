import { renderBaseLayout } from '../layouts/base.layout'
import { icon } from '../icons'
import { clawd } from '../components'

const COPY: Record<number, { title: string; text: string }> = {
  404: { title: 'Page not found', text: 'This page does not exist, or it moved. Check the address, or head back to the stats.' },
  500: { title: 'Something went wrong', text: 'An unexpected error happened on our side. It has been logged — please try again.' },
}

export function renderErrorPage({ status }: { status: number }): string {
  const copy = COPY[status] ?? COPY[500]
  return renderBaseLayout({
    title: `${copy.title} — Claude Usage · GaetanDev`,
    body: /* html */ `
      <main class="min-h-screen flex items-center justify-center p-6">
        <div class="glass rounded-3xl p-8 w-full max-w-xl text-center py-16">
          ${clawd('alert', 'w-20 mx-auto mt-6 mb-4')}
          <p class="text-7xl font-extrabold bg-gradient-to-r from-green-300 to-teal-300 bg-clip-text text-transparent">${status}</p>
          <h1 class="text-2xl font-bold text-white mt-4">${copy.title}</h1>
          <p class="text-gray-400 mt-2 max-w-md mx-auto">${copy.text}</p>
          <div class="mt-8 flex justify-center">
            <a href="/" class="inline-flex items-center justify-center uppercase font-bold tracking-wide rounded-xl transition-all duration-300 bg-green-400/80 hover:bg-green-400 text-black shadow-lg text-sm px-6 py-3 gap-2">${icon('home', 'w-4 h-4')} Back to stats</a>
          </div>
        </div>
      </main>`,
  })
}
