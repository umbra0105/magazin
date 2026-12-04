import { legalRoute } from "@/lib/legal-page";

const route = legalRoute("returns");

// se arată versiunea publicată în clipa cererii (din cache-ul ei); la build nu se citește baza
export const dynamic = "force-dynamic";
export const generateMetadata = route.generateMetadata;
export default route.Page;
