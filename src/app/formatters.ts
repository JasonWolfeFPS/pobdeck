const MAX_FORMATS = 64

/** Making a formatter is slow, so each is kept, by its language and options. */
function keep<Options extends object, Format>(make: (tag: string, options?: Options) => Format) {
  const formats = new Map<string, Format>()
  return (tag: string, options?: Options): Format => {
    const key = options ? `${tag}\0${JSON.stringify(options)}` : tag
    let found = formats.get(key)
    if (!found) {
      if (formats.size >= MAX_FORMATS) formats.clear()
      found = make(tag, options)
      formats.set(key, found)
    }
    return found
  }
}

export const numberFormat = keep<Intl.NumberFormatOptions, Intl.NumberFormat>(
  (tag, options) => new Intl.NumberFormat(tag, options),
)
export const relativeFormat = keep<Intl.RelativeTimeFormatOptions, Intl.RelativeTimeFormat>(
  (tag, options) => new Intl.RelativeTimeFormat(tag, options),
)
