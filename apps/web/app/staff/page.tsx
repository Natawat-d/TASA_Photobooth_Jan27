import { Customers } from "@/components/staff/Customers";

export default async function StaffCustomers({ searchParams }: { searchParams: Promise<{ pass?: string; ref?: string; find?: string; filter?: string }> }) {
  const { pass, ref, find, filter } = await searchParams;
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return <Customers pass={text(pass)} refNo={text(ref)} find={text(find)} filter={text(filter)} />;
}
