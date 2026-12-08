import { BlogClusterPage, blogClusterMetadata } from "@/components/blog/BlogPages";

// Cluster hub "Starting a PS Rental" — Indonesian counterpart: /blog/usaha-rental-ps.
export const metadata = blogClusterMetadata("business", "en");

export default function PsRentalBusinessClusterPage() {
  return <BlogClusterPage clusterKey="business" lang="en" />;
}
