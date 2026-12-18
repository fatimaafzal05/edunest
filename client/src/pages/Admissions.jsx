import { useNavigate } from 'react-router-dom';
import { fmtDate } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ResourcePage, Badge } from '../components/ui.jsx';

const STATUSES = [['new', 'New'], ['contacted', 'Contacted'], ['test_scheduled', 'Test scheduled'], ['admitted', 'Admitted'], ['rejected', 'Rejected']];

export default function Admissions() {
  const { user, can } = useAuth();
  const nav = useNavigate();
  return (
    <div className="stack">
      <div className="alert info small">
        Online admission form for your website: <b>{location.origin}/apply/&lt;your-school-slug&gt;</b> (exact link in Settings → School profile).
      </div>
      <ResourcePage
        title="Admission inquiries"
        sub={`Walk-ins, calls and online form submissions for ${user.school?.name}`}
        endpoint="/inquiries"
        canDelete={can('admissions.edit')}
        columns={[
          { key: 'createdAt', label: 'Date', render: (r) => fmtDate(r.createdAt) },
          { key: 'studentName', label: 'Student', render: (r) => <b>{r.studentName}</b> },
          { key: 'classApplied', label: 'Class' },
          { key: 'guardianName', label: 'Guardian' },
          { key: 'phone', label: 'Phone' },
          { key: 'source', label: 'Source' },
          { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
        ]}
        fields={[
          { name: 'studentName', label: 'Student name', required: true }, { name: 'classApplied', label: 'Class applied' },
          { name: 'guardianName', label: 'Guardian' }, { name: 'phone', label: 'Phone' }, { name: 'cnic', label: 'CNIC' },
          { name: 'source', label: 'Source', type: 'select', options: [['walk-in', 'Walk-in'], ['phone', 'Phone'], ['website', 'Website'], ['referral', 'Referral']] },
          { name: 'status', label: 'Status', type: 'select', options: STATUSES }, { name: 'message', label: 'Notes', type: 'textarea', full: true },
        ]}
        extraActions={(r) => can('students.create') && r.status !== 'admitted' && <button className="sm primary" onClick={() => nav('/app/students')}>Admit</button>}
      />
    </div>
  );
}
