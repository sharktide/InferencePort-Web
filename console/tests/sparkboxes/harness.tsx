import "../../src/styles/globals.css";
import {createRoot} from "react-dom/client";
import SparkboxesPanel from "../../src/components/console/panels/SparkboxesPanel";

const session={access_token:"fixture",user:{id:"11111111-1111-4111-8111-111111111111"}};
createRoot(document.getElementById("root")!).render(<main style={{maxWidth:1400,padding:24,margin:"0 auto",minWidth:0}}><SparkboxesPanel session={session} apiBase={location.origin+"/api"}/></main>);
