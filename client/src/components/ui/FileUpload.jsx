import { useRef, useState } from 'react';
import { validateReceiptFile } from '../../utils/formValidation.js';
import { Button } from './Button.jsx';
import { FormField } from './FormField.jsx';
import { Icon } from './Icon.jsx';

const defaultTypes = ['image/jpeg', 'image/png', 'image/webp'];

export function FileUpload({
  id,
  name,
  label = 'Upload a file',
  hint = 'JPG, PNG, or WebP. Maximum 5 MB.',
  accept = 'image/jpeg,image/png,image/webp',
  allowedTypes = defaultTypes,
  maxBytes = 5 * 1024 * 1024,
  required = false,
  disabled = false,
  file,
  error,
  onFileChange,
  className = ''
}) {
  const inputRef = useRef(null);
  const [internalFile, setInternalFile] = useState(null);
  const [localError, setLocalError] = useState('');
  const chosenFile = file === undefined ? internalFile : file;
  const fieldError = error || localError;
  const fieldHint = chosenFile ? 'Selected file is ready.' : hint;

  const handleChange = (event) => {
    const selected = event.target.files?.[0] || null;
    const validationError = validateReceiptFile(selected, { maxBytes, allowedTypes });
    setLocalError(validationError);
    if (validationError) {
      event.target.value = '';
      if (file === undefined) setInternalFile(null);
      onFileChange?.(null, validationError);
      return;
    }
    if (file === undefined) setInternalFile(selected);
    onFileChange?.(selected, '');
  };

  const clearFile = () => {
    if (inputRef.current) inputRef.current.value = '';
    if (file === undefined) setInternalFile(null);
    setLocalError('');
    onFileChange?.(null, '');
  };

  return (
    <FormField id={id || name} label={label} required={required} hint={fieldHint} error={fieldError} className={className}>
      {(fieldProps) => <div className="space-y-2">
        <label htmlFor={fieldProps.id} className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-sm font-semibold text-brand-700 transition hover:border-brand-500 hover:bg-blue-50 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent-600 ${disabled ? 'pointer-events-none opacity-55' : ''}`}>
          <Icon name="upload" size={17}/><span>{chosenFile ? 'Choose a different file' : 'Choose file'}</span>
          <input
            ref={inputRef}
            id={fieldProps.id}
            name={name}
            type="file"
            accept={accept}
            required={required && !chosenFile}
            disabled={disabled}
            aria-invalid={fieldProps['aria-invalid']}
            aria-describedby={fieldProps['aria-describedby']}
            onChange={handleChange}
            className="sr-only"
          />
        </label>
        {chosenFile && <div className="flex min-w-0 items-center gap-2 rounded-lg border border-line bg-white px-3 py-2">
          <Icon name="receipt" size={16} className="shrink-0 text-accent-700"/>
          <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700">{chosenFile.name}</span>
          <span className="shrink-0 text-[10px] text-muted">{(chosenFile.size / (1024 * 1024)).toFixed(2)} MB</span>
          <Button type="button" variant="subtle" size="icon" onClick={clearFile} disabled={disabled} aria-label="Remove selected file" className="size-8 min-h-8"><Icon name="close" size={15}/></Button>
        </div>}
      </div>}
    </FormField>
  );
}
