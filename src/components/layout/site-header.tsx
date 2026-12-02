import { getCategories, getSiteContent } from '@/server/services/catalog-service'
import { Header } from '@/components/layout/header'
import { AnnouncementBar } from '@/components/layout/announcement-bar'

/** Server wrapper that loads live categories and feeds them to the client header. */
export async function SiteHeader() {
  const [categories, content] = await Promise.all([getCategories(), getSiteContent()])
  return (
    <>
      {content.announcementEnabled && content.announcement && <AnnouncementBar text={content.announcement} />}
      <Header categories={categories} />
    </>
  )
}
