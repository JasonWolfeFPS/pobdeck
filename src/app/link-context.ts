import { createContext } from 'react'

/**
 * Where a link between things on the deck goes from here, given the address it was written with.
 * A place that shows some of a page can keep its links within itself. The text is not changed.
 */
export const LinkContext = createContext<(address: string) => string>((address) => address)
