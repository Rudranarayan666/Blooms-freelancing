export type CustomerSession = {
  uid: string
  phone: string | null
  email?: string
  name?: string
  phoneVerified?: boolean
  isProfileComplete?: boolean
}
