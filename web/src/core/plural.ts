const NUMBER = new Intl.NumberFormat('en-US')

export const formatCount = (n: number) => NUMBER.format(n)

export const plural = (n: number, one: string, many = `${one}s`) => `${formatCount(n)} ${n === 1 ? one : many}`
