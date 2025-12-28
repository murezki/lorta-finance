const SUPABASE_CONFIG = {
  url: 'https://rywipxgzsqevqjnhxnbs.supabase.co',
  anonKey: 'sb_publishable_ranVINiGPFxq3f1doLxFFA_s1x2MKcB'
};

// Initialize Supabase client
const supabase = window.supabase.createClient(
  SUPABASE_CONFIG.url,
  SUPABASE_CONFIG.anonKey
);

// Auth state management
class AuthManager {
  constructor() {
    this.currentUser = null;
    this.currentSession = null;
  }

  // Initialize auth and check session
  async init() {
    const { data: { session } } = await supabase.auth.getSession();
    this.currentSession = session;
    this.currentUser = session?.user || null;
    
    // Listen for auth changes
    supabase.auth.onAuthStateChange((event, session) => {
      this.currentSession = session;
      this.currentUser = session?.user || null;
      
      if (event === 'SIGNED_OUT') {
        // Clear local data and redirect to index
        this.clearUserData();
        window.location.href = 'index.html';
      }
    });

    return this.currentUser;
  }

  // Check if user is authenticated
  isAuthenticated() {
    return !!this.currentUser;
  }

  // Get current user
  getUser() {
    return this.currentUser;
  }

  // Get user ID
  getUserId() {
    return this.currentUser?.id || null;
  }

  // Get user email
  getUserEmail() {
    return this.currentUser?.email || null;
  }

  // Get user metadata
  getUserMetadata() {
    return this.currentUser?.user_metadata || {};
  }

  // Sign out
  async signOut() {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      
      this.clearUserData();
      window.location.href = 'index.html';
    } catch (error) {
      console.error('Sign out error:', error);
      throw error;
    }
  }

  // Require authentication (redirect to login if not authenticated)
  async requireAuth() {
    const user = await this.init();
    if (!user) {
      window.location.href = 'login.html';
      return false;
    }
    return true;
  }

  // Clear user data from local storage
  clearUserData() {
    // Clear any cached user data
    localStorage.removeItem('lorta_user_cache');
  }

  // Update user profile
  async updateProfile(updates) {
    try {
      const { data, error } = await supabase.auth.updateUser({
        data: updates
      });

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Profile update error:', error);
      throw error;
    }
  }

  // Change password
  async changePassword(newPassword) {
    try {
      const { data, error } = await supabase.auth.updateUser({
        password: newPassword
      });

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Password change error:', error);
      throw error;
    }
  }
}

// Database operations
class DatabaseManager {
  // Save transactions for current user
  async saveTransactions(transactions) {
    const userId = authManager.getUserId();
    if (!userId) throw new Error('User not authenticated');

    try {
      // First, delete existing transactions for this user
      await supabase
        .from('transactions')
        .delete()
        .eq('user_id', userId);

      // Then insert new transactions
      if (transactions && transactions.length > 0) {
        const { data, error } = await supabase
          .from('transactions')
          .insert(
            transactions.map(tx => ({
              user_id: userId,
              activity: tx.activity,
              transaction_id: tx.id,
              date: tx.date,
              price: tx.price,
              time: tx.time,
              category: tx.category,
              status: tx.status
            }))
          );

        if (error) throw error;
        return data;
      }
    } catch (error) {
      console.error('Save transactions error:', error);
      throw error;
    }
  }

  // Load transactions for current user
  async loadTransactions() {
    const userId = authManager.getUserId();
    if (!userId) throw new Error('User not authenticated');

    try {
      const { data, error } = await supabase
        .from('transactions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      // Convert back to app format
      return (data || []).map(tx => ({
        activity: tx.activity,
        id: tx.transaction_id,
        date: tx.date,
        price: tx.price,
        time: tx.time,
        category: tx.category,
        status: tx.status
      }));
    } catch (error) {
      console.error('Load transactions error:', error);
      throw error;
    }
  }

  // Save bills for current user
  async saveBills(bills) {
    const userId = authManager.getUserId();
    if (!userId) throw new Error('User not authenticated');

    try {
      // First, delete existing bills for this user
      await supabase
        .from('bills')
        .delete()
        .eq('user_id', userId);

      // Then insert new bills
      if (bills && bills.length > 0) {
        const { data, error } = await supabase
          .from('bills')
          .insert(
            bills.map(bill => ({
              user_id: userId,
              activity: bill.activity,
              bill_id: bill.id,
              date: bill.date,
              price: bill.price,
              time: bill.time,
              category: bill.category,
              status: bill.status
            }))
          );

        if (error) throw error;
        return data;
      }
    } catch (error) {
      console.error('Save bills error:', error);
      throw error;
    }
  }

  // Load bills for current user
  async loadBills() {
    const userId = authManager.getUserId();
    if (!userId) throw new Error('User not authenticated');

    try {
      const { data, error } = await supabase
        .from('bills')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      // Convert back to app format
      return (data || []).map(bill => ({
        activity: bill.activity,
        id: bill.bill_id,
        date: bill.date,
        price: bill.price,
        time: bill.time,
        category: bill.category,
        status: bill.status
      }));
    } catch (error) {
      console.error('Load bills error:', error);
      throw error;
    }
  }

  // Save user preferences
  async savePreferences(preferences) {
    const userId = authManager.getUserId();
    if (!userId) throw new Error('User not authenticated');

    try {
      const { data, error } = await supabase
        .from('user_preferences')
        .upsert({
          user_id: userId,
          preferences: preferences,
          updated_at: new Date().toISOString()
        });

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Save preferences error:', error);
      throw error;
    }
  }

  // Load user preferences
  async loadPreferences() {
    const userId = authManager.getUserId();
    if (!userId) throw new Error('User not authenticated');

    try {
      const { data, error } = await supabase
        .from('user_preferences')
        .select('preferences')
        .eq('user_id', userId)
        .single();

      if (error && error.code !== 'PGRST116') throw error; // PGRST116 = no rows
      return data?.preferences || {};
    } catch (error) {
      console.error('Load preferences error:', error);
      return {};
    }
  }
}

// Create global instances
const authManager = new AuthManager();
const dbManager = new DatabaseManager();

// Export for use in other scripts
window.authManager = authManager;
window.dbManager = dbManager;
window.supabase = window.supabase || supabase;
