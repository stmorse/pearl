interface NumberFieldProps {
  label: string
  value: number | null
  max: number
  onChange: (value: number | null) => void
}

export function NumberField({ label, value, max, onChange }: NumberFieldProps) {
  return (
    <label className="number-field">
      {label}
      <input
        type="number"
        min={0}
        max={max}
        value={value ?? ''}
        onChange={(event) => {
          const next = event.target.valueAsNumber
          onChange(Number.isNaN(next) ? null : next)
        }}
      />
    </label>
  )
}

interface ChoiceProps<T extends string> {
  label: string
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
}

/** A row of buttons, one of which is on. */
export function Choice<T extends string>({ label, options, value, onChange }: ChoiceProps<T>) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
