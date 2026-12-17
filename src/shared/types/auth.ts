export type CustomerSession = {
  uid: string
  phone: string | null
  name?: string
  phoneVerified?: boolean
  isProfileComplete?: boolean
}
