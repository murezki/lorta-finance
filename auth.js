// auth.js 
const SUPABASE_URL = 'https://rywipxgzsqevqjnhxnbs.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ5d2lweGd6c3FldnFqbmh4bmJzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY4NTcxMTMsImV4cCI6MjA4MjQzMzExM30.Z-EH9klib7Sq_5F3knlKqLY5OqACerOWRnIqt2N9A3w';
window.SUPABASE_ANON_KEY = SUPABASE_ANON_KEY; 

const { createClient } = window.supabase;
const supabaseAuthClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const authManager = {
  currentUser: null,
  
  async init() {
    console.log('🔧 Initializing authManager...');
    try {
      const { data: { session }, error } = await supabaseAuthClient.auth.getSession();
      
      if (error) {
        console.error('❌ Session error:', error);
        this.currentUser = null;
        return false;
      }
      
      if (session && session.user) {
        this.currentUser = session.user;
        console.log('✅ User authenticated:', this.currentUser.email);
        this.updateUserDisplay();
        return true;
      }
      
      console.log('⚠️ No active session');
      this.currentUser = null;
      return false;
    } catch (error) {
      console.error('❌ Auth init error:', error);
      this.currentUser = null;
      return false;
    }
  },
  
  isAuthenticated() {
    return this.currentUser !== null;
  },
  
  getCurrentUser() {
    return this.currentUser;
  },
  
  async signOut() {
    try {
      await supabaseAuthClient.auth.signOut();
      this.currentUser = null;
      window.location.href = 'index.html';
    } catch (error) {
      console.error('Sign out error:', error);
    }
  },
  
  updateUserDisplay() {
    if (!this.currentUser) return;
    
    const userName = this.currentUser.user_metadata?.full_name || 
                     this.currentUser.email?.split('@')[0] || 
                     'User';
    const userEmail = this.currentUser.email || '';
    
    const userNameEl = document.querySelector('.user__name');
    if (userNameEl) {
      userNameEl.textContent = userName;
    }
    
    const userMailEl = document.querySelector('.user__mail');
    if (userMailEl) {
      userMailEl.textContent = userEmail;
    }
    
    const userAvatar = document.querySelector('.user__avatar');
    if (userAvatar) {
      const initials = userName
        .split(' ')
        .map(n => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);
      
      userAvatar.innerHTML = '';
      userAvatar.textContent = initials;
      userAvatar.className = 'user__avatar user__avatar--initials';
    }
    
    console.log('✅ User display updated:', userName, userEmail);
  },
  
  async deleteAccount() {
    if (!this.currentUser) {
      console.error('❌ No user to delete');
      return false;
    }
    
    try {
      const userId = this.currentUser.id;
      
      const { error: dataError } = await supabaseAuthClient
        .from('user_data')
        .delete()
        .eq('user_id', userId);
      
      if (dataError) {
        console.error('❌ Error deleting user data:', dataError);
      }
      
      const { error: deleteError } = await supabaseAuthClient.rpc('delete_user');
      
      if (deleteError) {
        console.error('❌ Error deleting account:', deleteError);
        throw deleteError;
      }
      
      await supabaseAuthClient.auth.signOut();
      this.currentUser = null;
      
      console.log('✅ Account deleted successfully');
      return true;
    } catch (error) {
      console.error('❌ Delete account error:', error);
      
      try {
        await supabaseAuthClient.auth.admin.deleteUser(this.currentUser.id);
        await supabaseAuthClient.auth.signOut();
        this.currentUser = null;
        return true;
      } catch (fallbackError) {
        console.error('❌ Fallback delete also failed:', fallbackError);
        return false;
      }
    }
  }
};

const dbManager = {
  async ensureUserDataExists() {
    if (!authManager.isAuthenticated()) {
      return false;
    }
    
    const userId = authManager.currentUser.id;
    
    try {
      const { data, error } = await supabaseAuthClient
        .from('user_data')
        .select('id')
        .eq('user_id', userId)
        .single();
      
      if (error && error.code === 'PGRST116') {
        const { error: insertError } = await supabaseAuthClient
          .from('user_data')
          .insert({
            user_id: userId,
            transactions: [],
            bills: [],
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          });
        
        if (insertError) {
          console.error('❌ Failed to create initial user_data:', insertError);
          return false;
        }
        
        console.log('✅ Created initial user_data record');
        return true;
      }
      
      if (error) {
        console.error('❌ Error checking user_data:', error);
        return false;
      }
      
      return true;
    } catch (error) {
      console.error('❌ ensureUserDataExists error:', error);
      return false;
    }
  },
  
  async saveTransactions(transactions) {
    if (!authManager.isAuthenticated()) {
      console.warn('⚠️ Not authenticated, skipping save');
      return;
    }
    
    const userId = authManager.currentUser.id;
    
    try {
      await this.ensureUserDataExists();
      
      const { error } = await supabaseAuthClient
        .from('user_data')
        .update({
          transactions: transactions,
          updated_at: new Date().toISOString()
        })
        .eq('user_id', userId);
      
      if (error) {
        console.error('❌ Save transactions error:', error);
        throw error;
      }
      
      console.log('✅ Transactions saved');
    } catch (error) {
      console.error('❌ saveTransactions error:', error);
    }
  },
  
  async saveBills(bills) {
    if (!authManager.isAuthenticated()) {
      console.warn('⚠️ Not authenticated, skipping save');
      return;
    }
    
    const userId = authManager.currentUser.id;
    
    try {
      await this.ensureUserDataExists();
      
      const { error } = await supabaseAuthClient
        .from('user_data')
        .update({
          bills: bills,
          updated_at: new Date().toISOString()
        })
        .eq('user_id', userId);
      
      if (error) {
        console.error('❌ Save bills error:', error);
        throw error;
      }
      
      console.log('✅ Bills saved');
    } catch (error) {
      console.error('❌ saveBills error:', error);
    }
  },
  
  async loadTransactions() {
    if (!authManager.isAuthenticated()) {
      return [];
    }
    
    const userId = authManager.currentUser.id;
    
    try {
      await this.ensureUserDataExists();
      
      const { data, error } = await supabaseAuthClient
        .from('user_data')
        .select('transactions')
        .eq('user_id', userId)
        .single();
      
      if (error) {
        if (error.code === 'PGRST116') {
          console.log('ℹ️ No transactions data yet');
          return [];
        }
        throw error;
      }
      
      console.log('✅ Loaded transactions:', data?.transactions?.length || 0);
      return data?.transactions || [];
    } catch (error) {
      console.error('❌ Load transactions error:', error);
      return [];
    }
  },
  
  async loadBills() {
    if (!authManager.isAuthenticated()) {
      return [];
    }
    
    const userId = authManager.currentUser.id;
    
    try {
      await this.ensureUserDataExists();
      
      const { data, error } = await supabaseAuthClient
        .from('user_data')
        .select('bills')
        .eq('user_id', userId)
        .single();
      
      if (error) {
        if (error.code === 'PGRST116') {
          console.log('ℹ️ No bills data yet');
          return [];
        }
        throw error;
      }
      
      console.log('✅ Loaded bills:', data?.bills?.length || 0);
      return data?.bills || [];
    } catch (error) {
      console.error('❌ Load bills error:', error);
      return [];
    }
  }
};

console.log('✅ auth.js loaded successfully');