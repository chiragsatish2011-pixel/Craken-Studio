type Props = { name: string }

export function Hero({ name }: Props) {
  return (
    <header className="px-8 py-24 text-center">
      <h1 className="text-lg md:text-xl font-semibold text-slate-900">Hello, {name}</h1>
      <p className="text-gray-500 text-base">Welcome back.</p>
      <a className={name ? 'text-blue-600' : 'text-gray-400'} href="/start">
        Start
      </a>
    </header>
  )
}
