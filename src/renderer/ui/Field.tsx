import { useId, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react'

interface BaseFieldProps {
  id?: string
  label?: string
  hint?: string
  error?: string
  className?: string
}

export interface InputFieldProps
  extends BaseFieldProps,
    Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'className'> {
  multiline?: false
}

export interface TextareaFieldProps
  extends BaseFieldProps,
    Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id' | 'className'> {
  multiline: true
}

export type FieldProps = InputFieldProps | TextareaFieldProps

export function Field(props: FieldProps) {
  const autoId = useId()
  const { id, label, hint, error, className } = props
  const fieldId = id ?? autoId
  const hintId = hint ? `${fieldId}-hint` : undefined
  const errorId = error ? `${fieldId}-error` : undefined
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined

  return (
    <div className={className ? `ui-field ${className}` : 'ui-field'}>
      {label ? (
        <label className="ui-field-label" htmlFor={fieldId}>
          {label}
        </label>
      ) : null}
      {props.multiline ? (
        (() => {
          const { multiline: _m, id: _i, label: _l, hint: _h, error: _e, className: _c, ...rest } = props
          return (
            <textarea
              id={fieldId}
              className="ui-field-input"
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={describedBy}
              {...rest}
            />
          )
        })()
      ) : (
        (() => {
          const { multiline: _m, id: _i, label: _l, hint: _h, error: _e, className: _c, ...rest } = props
          return (
            <input
              id={fieldId}
              className="ui-field-input"
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={describedBy}
              {...rest}
            />
          )
        })()
      )}
      {error ? (
        <span id={errorId} className="ui-field-error" role="alert">
          {error}
        </span>
      ) : null}
      {hint ? (
        <span id={hintId} className="ui-field-hint">
          {hint}
        </span>
      ) : null}
    </div>
  )
}
