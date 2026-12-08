export function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function containsText(value) {
  return { $regex: escapeRegex(value), $options: 'i' };
}
