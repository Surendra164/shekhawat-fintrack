import { Icon } from './Icon.jsx';
import { Input } from './Input.jsx';

export function SearchInput({ label = 'Search', placeholder = 'Search...', ...props }) {
  return <Input type="search" label={label} placeholder={placeholder} leading={<Icon name="search" size={17}/>} {...props} />;
}
