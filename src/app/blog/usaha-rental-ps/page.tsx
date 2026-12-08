import { BlogClusterPage, blogClusterMetadata } from "@/components/blog/BlogPages";

// Cluster hub "Usaha Rental PS" — English counterpart: /en/blog/ps-rental-business.
export const metadata = blogClusterMetadata("business", "id");

export default function UsahaRentalPsClusterPage() {
  return <BlogClusterPage clusterKey="business" lang="id" />;
}
