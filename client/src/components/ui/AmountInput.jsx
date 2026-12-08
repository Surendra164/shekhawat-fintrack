import { Input } from './Input.jsx';

export function AmountInput({ min = '0.01', step = '0.01', inputMode = 'decimal', ...props }) {
  return <Input type="number" min={min} step={step} inputMode={inputMode} {...props} />;
}
