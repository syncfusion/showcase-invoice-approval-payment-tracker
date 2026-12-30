import { useNavigate } from 'react-router-dom';
import { ButtonComponent } from '@syncfusion/ej2-react-buttons';

export function Unavailable({ title, children }: { title: string; children: string }) {
  const navigate = useNavigate();
  return <div className="page"><div className="page-header"><h1>{title}</h1></div><div className="app-empty"><h3>Not available yet</h3><p>{children}</p><ButtonComponent onClick={() => void navigate('/invoices')}>Go to Invoices</ButtonComponent></div></div>;
}
