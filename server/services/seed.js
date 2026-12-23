import bcrypt from 'bcryptjs';

export const DEMO_MATCH = {
  id: 'demo',
  title: 'India vs Australia — Live Demo',
  teamA: 'IND',
  teamB: 'AUS',
  oversPerInnings: 5,
  status: 'live',
  currentInnings: 1,
};

export async function seedAdminAndMatches({ store, adminEmail, adminPassword, adminName }) {
  await store.upsertMatch(DEMO_MATCH);

  if (adminEmail && adminPassword) {
    const cleanEmail = adminEmail.toLowerCase().trim();
    const existing = await store.findUserByEmail(cleanEmail);
    if (!existing) {
      const passwordHash = await bcrypt.hash(adminPassword, 10);
      await store.createUser({
        email: cleanEmail,
        name: adminName || 'Admin',
        passwordHash,
        role: 'admin',
      });
      console.log(`Seeded admin account: ${cleanEmail}`);
    }
  }
}
