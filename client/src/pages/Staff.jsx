import { useState } from 'react';
import { rs, fmtDate } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ResourcePage, Modal, Badge, Tabs, printNow } from '../components/ui.jsx';

const DEPARTMENTS = ['Teaching', 'Admin', 'Support', 'Transport', 'Security'];

const FIELDS = [
  { name: 'name', label: 'Full name', required: true },
  { name: 'designation', label: 'Designation' },
  { name: 'department', label: 'Department', type: 'select', options: DEPARTMENTS.map((d) => [d, d]) },
  { name: 'cnic', label: 'CNIC' },
  { name: 'phone', label: 'Phone' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'qualification', label: 'Qualification' },
  { name: 'joinDate', label: 'Joining date', type: 'date' },
  { name: 'basicSalary', label: 'Basic salary', type: 'number' },
  { name: 'allowances', label: 'Allowances', type: 'number' },
  { name: 'bankAccount', label: 'Bank account / IBAN' },
  { name: 'status', label: 'Status', type: 'select', options: [['active', 'Active'], ['left', 'Left']] },
  { name: 'address', label: 'Address', full: true },
];

function ProfileModal({ staff, school, onClose }) {
  const [tab, setTab] = useState('card');
  return (
    <Modal title={staff.name} onClose={onClose} wide footer={<><button onClick={onClose}>Close</button><button className="primary" onClick={printNow}>Print</button></>}>
      <div className="no-print"><Tabs value={tab} onChange={setTab} tabs={[['card', 'ID card'], ['profile', 'Profile'], ['letter', 'Experience letter']]} /></div>
      {tab === 'card' && (
        <div className="printable doc" style={{ width: 340, margin: '0 auto' }}>
          <h2 style={{ fontSize: 16 }}>{school}</h2>
          <div className="sub">Employee identity card</div>
          <table><tbody>
            <tr><th>Name</th><td>{staff.name}</td></tr>
            <tr><th>Employee #</th><td>{staff.employeeNo}</td></tr>
            <tr><th>Designation</th><td>{staff.designation}</td></tr>
            <tr><th>Department</th><td>{staff.department}</td></tr>
            <tr><th>CNIC</th><td>{staff.cnic}</td></tr>
            <tr><th>Phone</th><td>{staff.phone}</td></tr>
          </tbody></table>
          <p className="small" style={{ textAlign: 'center', marginTop: 8 }}>Card ID: {staff.qrToken}</p>
        </div>
      )}
      {tab === 'profile' && (
        <div className="printable doc">
          <h2>{school}</h2>
          <div className="sub">Staff profile</div>
          <table><tbody>
            {[['Name', staff.name], ['Employee #', staff.employeeNo], ['Designation', staff.designation], ['Department', staff.department], ['CNIC', staff.cnic],
              ['Phone', staff.phone], ['Email', staff.email], ['Qualification', staff.qualification], ['Joined', fmtDate(staff.joinDate)],
              ['Basic salary', rs(staff.basicSalary)], ['Allowances', rs(staff.allowances)], ['Bank account', staff.bankAccount], ['Address', staff.address], ['Status', staff.status]]
              .map(([k, v]) => <tr key={k}><th style={{ width: 180 }}>{k}</th><td>{v}</td></tr>)}
          </tbody></table>
          {staff.documents?.length > 0 && <p>Documents: {staff.documents.map((d) => <a key={d.url} href={d.url} target="_blank" rel="noreferrer" style={{ marginRight: 8 }}>{d.name}</a>)}</p>}
        </div>
      )}
      {tab === 'letter' && (
        <div className="printable doc" style={{ lineHeight: 1.8 }}>
          <h2>{school}</h2>
          <div className="sub">Experience certificate</div>
          <p>Date: {fmtDate(new Date())}</p>
          <p><b>To whom it may concern</b></p>
          <p>
            This is to certify that <b>{staff.name}</b>{staff.cnic ? `, CNIC ${staff.cnic},` : ''} worked at {school} as <b>{staff.designation || 'staff member'}</b> in the {staff.department} department
            from <b>{fmtDate(staff.joinDate) || '__________'}</b> to <b>{staff.status === 'left' ? '__________' : 'date'}</b>.
          </p>
          <p>During this period we found them hardworking, punctual and of good character. We wish them success in the future.</p>
          <p style={{ marginTop: 60 }}>______________________<br />Principal / Owner<br />{school}</p>
        </div>
      )}
    </Modal>
  );
}

export default function Staff() {
  const { can, user } = useAuth();
  const [profile, setProfile] = useState(null);
  return (
    <>
      <ResourcePage
        title="Staff & HR"
        sub="Teachers, office staff, guards and drivers with documents and ID cards."
        endpoint="/hr/staff"
        fields={FIELDS}
        canCreate={can('staff.create')}
        canEdit={can('staff.edit')}
        canDelete={can('staff.delete')}
        columns={[
          { key: 'employeeNo', label: 'Emp #' },
          { key: 'name', label: 'Name', render: (r) => <b>{r.name}</b> },
          { key: 'designation', label: 'Designation' },
          { key: 'department', label: 'Department' },
          { key: 'phone', label: 'Phone' },
          { key: 'basicSalary', label: 'Salary', num: true, render: (r) => rs((r.basicSalary || 0) + (r.allowances || 0)) },
          { key: 'status', label: 'Status', render: (r) => <Badge>{r.status}</Badge> },
        ]}
        extraActions={(r) => <button className="sm" onClick={() => setProfile(r)}>Profile / ID</button>}
      />
      {profile && <ProfileModal staff={profile} school={user.school?.name} onClose={() => setProfile(null)} />}
    </>
  );
}
