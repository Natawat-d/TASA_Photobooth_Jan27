import { Customers } from "@/components/staff/Customers";

export default async function StaffCustomers({ searchParams }: { searchParams: Promise<{ pass?: string; find?: string; filter?: string }> }) {
  const { pass, find, filter } = await searchParams;
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return <Customers pass={text(pass)} find={text(find)} filter={text(filter)} />;
}
