import { Link } from "react-router-dom";
import { Empty, PageHeader } from "../components/ui";

export default function NotFound() {
  return (
    <div>
      <PageHeader title="Page not found" />
      <div className="card">
        <Empty icon="alert" title="This page does not exist" text="Check the address, or go back to the dashboard." />
        <div style={{ textAlign: "center", paddingBottom: 24 }}><Link to="/dashboard"><button>Back to dashboard</button></Link></div>
      </div>
    </div>
  );
}
