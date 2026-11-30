
export function toJSONTransform(doc, ret) {
  ret.id = ret._id.toString();
  delete ret._id;
  delete ret.__v;
  return ret;
}

export const toJSONOptions = { transform: toJSONTransform };