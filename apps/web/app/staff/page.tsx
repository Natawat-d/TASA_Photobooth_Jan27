import { Customers } from "@/components/staff/Customers";

export default async function StaffCustomers({ searchParams }: { searchParams: Promise<{ pass?: string; find?: string }> }) {
  const { pass, find } = await searchParams;
  return <Customers pass={typeof pass === "string" ? pass : ""} find={typeof find === "string" ? find : ""} />;
}
