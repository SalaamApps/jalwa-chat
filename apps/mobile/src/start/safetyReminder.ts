// 'false' from a managed account's sign-in on this phone until it has seen the safety reminder, then 'true'
const safetyKeyOf = (userId: string) => `jalwa.seenSafety.${userId}`

export default safetyKeyOf
